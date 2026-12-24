import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlarmClock, ArrowLeftRight, Play, Radio, Square, Users } from 'lucide-react';
import { useNexus, usePlaybackTime } from '../context/NexusContext';

const SYNC_CHANNEL_NAME = 'nexus_sync_room_v1';
const ALARM_STORAGE_KEY = 'nexus_wake_alarm_v1';

interface SyncRoomMessage {
  type: 'sync-state';
  room: string;
  senderId: string;
  trackId: string | null;
  trackTitle?: string;
  isPlaying: boolean;
  positionSec: number;
  sentAt: number;
}

interface WakeAlarmConfig {
  enabled: boolean;
  timeHHMM: string;
  trackId: string;
  fadeSec: number;
}

function loadWakeAlarmConfig(): WakeAlarmConfig {
  try {
    const raw = localStorage.getItem(ALARM_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<WakeAlarmConfig>;
      return {
        enabled: Boolean(parsed.enabled),
        timeHHMM: typeof parsed.timeHHMM === 'string' && /^\d{2}:\d{2}$/.test(parsed.timeHHMM) ? parsed.timeHHMM : '07:00',
        trackId: typeof parsed.trackId === 'string' ? parsed.trackId : '',
        fadeSec: parsed.fadeSec === 15 || parsed.fadeSec === 60 ? parsed.fadeSec : 30,
      };
    }
  } catch {
    // ignore storage errors
  }
  return { enabled: false, timeHHMM: '07:00', trackId: '', fadeSec: 30 };
}

export const StudioExtrasPanel: React.FC = () => {
  const {
    library,
    currentMedia,
    isPlaying,
    playItem,
    togglePlay,
    seekTo,
    triggerWakeFadeIn,
    pushToast,
  } = useNexus();
  const { currentTime } = usePlaybackTime();

  const musicTracks = useMemo(() => library.filter((m) => m.category === 'music'), [library]);

  // 1. BroadcastChannel Sync Room
  const [roomCode, setRoomCode] = useState('NEXUS-SALA-1');
  const [joinedRoom, setJoinedRoom] = useState<string | null>(null);
  const [role, setRole] = useState<'host' | 'listener'>('host');
  const [measuredDriftMs, setMeasuredDriftMs] = useState<number | null>(null);
  const [lastSyncInfo, setLastSyncInfo] = useState<string>('Nenhuma transmissão ativa');
  const senderIdRef = useRef(`tab-${Math.random().toString(36).slice(2, 8)}`);
  const channelRef = useRef<BroadcastChannel | null>(null);

  // Refs to keep interval fresh without recreating channel constantly
  const liveStateRef = useRef({
    currentMediaId: currentMedia?.id ?? null,
    currentMediaTitle: currentMedia?.title ?? '',
    isPlaying,
    currentTime,
  });
  liveStateRef.current = {
    currentMediaId: currentMedia?.id ?? null,
    currentMediaTitle: currentMedia?.title ?? '',
    isPlaying,
    currentTime,
  };

  useEffect(() => {
    if (!joinedRoom || typeof BroadcastChannel === 'undefined') {
      channelRef.current?.close();
      channelRef.current = null;
      return;
    }

    const ch = new BroadcastChannel(SYNC_CHANNEL_NAME);
    channelRef.current = ch;

    const sendSnapshot = () => {
      const s = liveStateRef.current;
      const msg: SyncRoomMessage = {
        type: 'sync-state',
        room: joinedRoom,
        senderId: senderIdRef.current,
        trackId: s.currentMediaId,
        trackTitle: s.currentMediaTitle,
        isPlaying: s.isPlaying,
        positionSec: s.currentTime,
        sentAt: Date.now(),
      };
      ch.postMessage(msg);
      setLastSyncInfo(
        s.currentMediaId
          ? `Transmitindo "${s.currentMediaTitle}" em ${s.currentTime.toFixed(1)}s`
          : 'Aguardando faixa no Host'
      );
    };

    ch.onmessage = (ev: MessageEvent<SyncRoomMessage>) => {
      const msg = ev.data;
      if (!msg || msg.type !== 'sync-state' || msg.room !== joinedRoom || msg.senderId === senderIdRef.current) {
        return;
      }
      if (role !== 'listener') return;

      const elapsedSec = msg.isPlaying ? Math.max(0, (Date.now() - msg.sentAt) / 1000) : 0;
      const expectedPos = msg.positionSec + elapsedSec;
      const localState = liveStateRef.current;
      const driftSec = Math.abs(localState.currentTime - expectedPos);
      setMeasuredDriftMs(Math.round(driftSec * 1000));
      setLastSyncInfo(`Recebido de outro aparelho/aba: "${msg.trackTitle || 'Faixa'}" (${Math.round(driftSec * 1000)} ms)`);

      if (msg.trackId && msg.trackId !== localState.currentMediaId) {
        const target = library.find((m) => m.id === msg.trackId);
        if (target) {
          void playItem(target, undefined, false, { startPositionSec: expectedPos });
          return;
        }
      }

      if (msg.isPlaying !== localState.isPlaying) {
        void togglePlay();
      }
      if (driftSec > 0.08) {
        seekTo(expectedPos);
      }
    };

    let intervalId: number | null = null;
    if (role === 'host') {
      sendSnapshot();
      intervalId = window.setInterval(sendSnapshot, 1800);
    } else {
      setLastSyncInfo(`Ouvinte conectado à sala "${joinedRoom}"`);
    }

    return () => {
      if (intervalId !== null) window.clearInterval(intervalId);
      ch.close();
      channelRef.current = null;
    };
  }, [joinedRoom, library, playItem, role, seekTo, togglePlay]);

  // 2. A/B Version Comparator
  const [trackAId, setTrackAId] = useState<string>('');
  const [trackBId, setTrackBId] = useState<string>('');
  const [activeSlot, setActiveSlot] = useState<'A' | 'B'>('A');

  useEffect(() => {
    if (musicTracks.length === 0) return;
    if (!trackAId || !musicTracks.some((m) => m.id === trackAId)) {
      setTrackAId(musicTracks[0].id);
    }
    if (!trackBId || !musicTracks.some((m) => m.id === trackBId)) {
      setTrackBId((musicTracks[1] ?? musicTracks[0]).id);
    }
  }, [musicTracks, trackAId, trackBId]);

  const handleToggleAB = async () => {
    const targetSlot: 'A' | 'B' = activeSlot === 'A' ? 'B' : 'A';
    const targetId = targetSlot === 'A' ? trackAId : trackBId;
    const targetTrack = musicTracks.find((m) => m.id === targetId);
    if (!targetTrack) {
      pushToast('Selecione duas faixas de música na biblioteca para comparar.', 'warning');
      return;
    }
    const capturedTime = currentMedia ? currentTime : 0;
    setActiveSlot(targetSlot);
    await playItem(targetTrack, undefined, false, { startPositionSec: capturedTime });
    pushToast(`Comparador A/B: alternado para Versão ${targetSlot} (${capturedTime.toFixed(1)}s).`, 'info');
  };

  // 3. Wake-Up Alarm with Gradual Fade-In
  const [alarm, setAlarm] = useState<WakeAlarmConfig>(() => loadWakeAlarmConfig());

  useEffect(() => {
    if (!alarm.trackId && musicTracks[0]) {
      setAlarm((prev) => ({ ...prev, trackId: musicTracks[0].id }));
    }
  }, [alarm.trackId, musicTracks]);

  const updateAlarm = (patch: Partial<WakeAlarmConfig>) => {
    setAlarm((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(ALARM_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const handleTestAlarmFade = async () => {
    const track = musicTracks.find((m) => m.id === alarm.trackId) ?? musicTracks[0];
    if (!track) {
      pushToast('Adicione pelo menos uma música antes de testar o despertador.', 'warning');
      return;
    }
    await triggerWakeFadeIn(track, Math.min(alarm.fadeSec, 8));
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      {/* Feature 1: Sala Sincronizada via BroadcastChannel */}
      <section
        aria-label="Sala Sincronizada Local"
        className="rounded-xl border p-4 flex flex-col gap-3"
        style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Radio className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />
            <h2 className="text-sm font-semibold" style={{ color: 'var(--nm-text)' }}>
              Sala Sincronizada (Multi-Aba)
            </h2>
          </div>
          {joinedRoom && (
            <span
              className="text-[10px] font-semibold px-2 py-0.5 rounded border"
              style={{ borderColor: 'var(--nm-accent-bright)', color: 'var(--nm-accent-bright)' }}
            >
              Ativa
            </span>
          )}
        </div>
        <p className="text-xs leading-relaxed" style={{ color: 'var(--nm-text-secondary)' }}>
          Sincronize play, pause e linha do tempo entre abas ou janelas locais do navegador via BroadcastChannel sem servidor externo.
        </p>

        <div className="flex items-center gap-2">
          <input
            type="text"
            value={roomCode}
            onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
            placeholder="Código da sala"
            aria-label="Código da sala sincronizada"
            disabled={Boolean(joinedRoom)}
            className="flex-1 min-w-0 px-3 py-1.5 rounded-lg border text-xs font-mono-tabular outline-none"
            style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
          />
          <select
            aria-label="Papel na sala"
            value={role}
            disabled={Boolean(joinedRoom)}
            onChange={(e) => setRole(e.target.value as 'host' | 'listener')}
            className="px-2.5 py-1.5 rounded-lg border text-xs outline-none"
            style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
          >
            <option value="host">Host (Emissor)</option>
            <option value="listener">Ouvinte</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          {joinedRoom ? (
            <button
              type="button"
              onClick={() => {
                setJoinedRoom(null);
                setMeasuredDriftMs(null);
                setLastSyncInfo('Sala encerrada');
              }}
              className="w-full py-2 px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-text)' }}
            >
              <Square className="w-3.5 h-3.5" />
              Sair da Sala ({joinedRoom})
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                const code = roomCode.trim() || 'NEXUS-SALA-1';
                setJoinedRoom(code);
                pushToast(`Conectado à sala "${code}" como ${role === 'host' ? 'Host' : 'Ouvinte'}.`, 'success');
              }}
              className="w-full py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
            >
              <Users className="w-3.5 h-3.5" />
              Entrar na Sala
            </button>
          )}
        </div>

        <div
          className="rounded-lg border px-3 py-2 text-[11px] flex items-center justify-between gap-2"
          style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
        >
          <span className="truncate" style={{ color: 'var(--nm-text-secondary)' }}>
            {lastSyncInfo}
          </span>
          {measuredDriftMs !== null && (
            <span className="font-mono-tabular shrink-0" style={{ color: 'var(--nm-accent-bright)' }}>
              {measuredDriftMs} ms
            </span>
          )}
        </div>
      </section>

      {/* Feature 2: Comparador de Versões (A/B) */}
      <section
        aria-label="Comparador de Versões A/B"
        className="rounded-xl border p-4 flex flex-col gap-3"
        style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ArrowLeftRight className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />
            <h2 className="text-sm font-semibold" style={{ color: 'var(--nm-text)' }}>
              Comparador de Versões (A/B)
            </h2>
          </div>
          <span
            className="text-[10px] font-mono-tabular font-semibold px-2 py-0.5 rounded border"
            style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-accent-bright)' }}
          >
            Ativa: {activeSlot}
          </span>
        </div>
        <p className="text-xs leading-relaxed" style={{ color: 'var(--nm-text-secondary)' }}>
          Alterne instantaneamente entre duas faixas ou masterizações mantendo o exato segundo de reprodução atual.
        </p>

        <label className="flex flex-col gap-1 text-[11px]">
          <span style={{ color: 'var(--nm-text-secondary)' }}>Faixa A (Referência)</span>
          <select
            aria-label="Selecionar faixa A"
            value={trackAId}
            onChange={(e) => setTrackAId(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border text-xs outline-none"
            style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
          >
            {musicTracks.length === 0 && <option value="">Nenhuma música na biblioteca</option>}
            {musicTracks.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title} — {m.artist} ({m.format})
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-[11px]">
          <span style={{ color: 'var(--nm-text-secondary)' }}>Faixa B (Comparação)</span>
          <select
            aria-label="Selecionar faixa B"
            value={trackBId}
            onChange={(e) => setTrackBId(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border text-xs outline-none"
            style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
          >
            {musicTracks.length === 0 && <option value="">Nenhuma música na biblioteca</option>}
            {musicTracks.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title} — {m.artist} ({m.format})
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          disabled={musicTracks.length === 0}
          onClick={() => void handleToggleAB()}
          className="mt-auto py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
        >
          <ArrowLeftRight className="w-3.5 h-3.5" />
          Alternar A ↔ B neste instante
        </button>
      </section>

      {/* Feature 3: Despertador com Fade-in Gradual */}
      <section
        aria-label="Despertador com Fade-in"
        className="rounded-xl border p-4 flex flex-col gap-3"
        style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlarmClock className="w-4 h-4" style={{ color: 'var(--nm-accent-bright)' }} />
            <h2 className="text-sm font-semibold" style={{ color: 'var(--nm-text)' }}>
              Despertador com Fade-in
            </h2>
          </div>
          <input
            type="checkbox"
            aria-label="Ativar despertador com fade-in"
            checked={alarm.enabled}
            onChange={(e) => {
              updateAlarm({ enabled: e.target.checked });
              pushToast(
                e.target.checked ? `Despertador programado para ${alarm.timeHHMM}.` : 'Despertador desativado.',
                'info'
              );
            }}
          />
        </div>
        <p className="text-xs leading-relaxed" style={{ color: 'var(--nm-text-secondary)' }}>
          Inicia automaticamente a faixa escolhida no volume 0% e sobe suavemente até o volume normal (com a aba aberta).
        </p>

        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 text-[11px]">
            <span style={{ color: 'var(--nm-text-secondary)' }}>Horário</span>
            <input
              type="time"
              aria-label="Horário do despertador"
              value={alarm.timeHHMM}
              onChange={(e) => updateAlarm({ timeHHMM: e.target.value })}
              className="px-2.5 py-1.5 rounded-lg border text-xs font-mono-tabular outline-none"
              style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
            />
          </label>
          <label className="flex flex-col gap-1 text-[11px]">
            <span style={{ color: 'var(--nm-text-secondary)' }}>Rampa (Fade-in)</span>
            <select
              aria-label="Duração do fade-in"
              value={alarm.fadeSec}
              onChange={(e) => updateAlarm({ fadeSec: Number(e.target.value) })}
              className="px-2.5 py-1.5 rounded-lg border text-xs outline-none"
              style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
            >
              <option value={15}>15 segundos</option>
              <option value={30}>30 segundos</option>
              <option value={60}>60 segundos</option>
            </select>
          </label>
        </div>

        <label className="flex flex-col gap-1 text-[11px]">
          <span style={{ color: 'var(--nm-text-secondary)' }}>Música para despertar</span>
          <select
            aria-label="Música do despertador"
            value={alarm.trackId}
            onChange={(e) => updateAlarm({ trackId: e.target.value })}
            className="px-2.5 py-1.5 rounded-lg border text-xs outline-none"
            style={{ backgroundColor: 'var(--nm-surface-muted)', borderColor: 'var(--nm-border-subtle)' }}
          >
            {musicTracks.length === 0 && <option value="">Nenhuma música na biblioteca</option>}
            {musicTracks.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title} — {m.artist}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          disabled={musicTracks.length === 0}
          onClick={() => void handleTestAlarmFade()}
          className="mt-auto py-2 px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          style={{ borderColor: 'var(--nm-border)', color: 'var(--nm-accent-bright)' }}
        >
          <Play className="w-3.5 h-3.5" fill="currentColor" />
          Testar Fade-in Agora
        </button>
      </section>
    </div>
  );
};
