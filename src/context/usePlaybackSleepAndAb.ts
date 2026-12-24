import { useCallback, useEffect, useRef, useState } from 'react';
import { audioEngine } from '../services/audioEngine';
import { SleepTimerMode, SleepTimerState } from '../types/media';

export function usePlaybackSleepAndAb(opts: {
  setIsPlaying: React.Dispatch<React.SetStateAction<boolean>>;
  pushToast: (text: string, tone?: 'info' | 'success' | 'warning' | 'error') => void;
}) {
  const { setIsPlaying, pushToast } = opts;

  const [sleepTimer, setSleepTimer] = useState<SleepTimerState>({
    mode: 'off',
    remainingSec: 0,
    fadeOut: true,
    pausePlayback: true,
  });
  const sleepTimerRef = useRef(sleepTimer);
  sleepTimerRef.current = sleepTimer;

  const [abLoop, setAbLoop] = useState<{ startSec: number | null; endSec: number | null; enabled: boolean }>({
    startSec: null,
    endSec: null,
    enabled: false,
  });
  const abLoopRef = useRef(abLoop);
  abLoopRef.current = abLoop;

  useEffect(() => {
    if (sleepTimer.mode !== 'minutes' || sleepTimer.remainingSec <= 0) return;
    const interval = window.setInterval(() => {
      setSleepTimer((prev) => {
        if (prev.mode !== 'minutes') return prev;
        if (prev.remainingSec <= 1) {
          if (prev.fadeOut) {
            void audioEngine.fadeOutAndPause(1.8);
          } else {
            audioEngine.pause();
          }
          setIsPlaying(false);
          pushToast('Timer de sono concluído — reprodução pausada.', 'info');
          return { mode: 'off', remainingSec: 0, fadeOut: prev.fadeOut, pausePlayback: prev.pausePlayback };
        }
        return { ...prev, remainingSec: prev.remainingSec - 1 };
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [pushToast, setIsPlaying, sleepTimer.mode, sleepTimer.remainingSec > 0]);

  const setAbLoopStart = useCallback((sec?: number) => {
    const pos = sec !== undefined ? sec : audioEngine.getAudioElement().currentTime;
    setAbLoop((prev) => ({
      startSec: Math.max(0, pos),
      endSec: prev.endSec !== null && prev.endSec > pos ? prev.endSec : null,
      enabled: prev.endSec !== null && prev.endSec > pos ? prev.enabled : false,
    }));
  }, []);

  const setAbLoopEnd = useCallback((sec?: number) => {
    const pos = sec !== undefined ? sec : audioEngine.getAudioElement().currentTime;
    setAbLoop((prev) => {
      const start = prev.startSec ?? 0;
      const validEnd = pos > start + 0.3 ? pos : start + 0.5;
      return { startSec: start, endSec: validEnd, enabled: true };
    });
  }, []);

  const clearAbLoop = useCallback(() => {
    setAbLoop({ startSec: null, endSec: null, enabled: false });
  }, []);

  const toggleAbLoop = useCallback(() => {
    setAbLoop((prev) => {
      if (prev.startSec === null || prev.endSec === null || prev.endSec <= prev.startSec) return prev;
      return { ...prev, enabled: !prev.enabled };
    });
  }, []);

  const startSleepTimer = useCallback(
    (mode: SleepTimerMode, minutes = 15, fadeOut = true) => {
      if (mode === 'off') {
        setSleepTimer({ mode: 'off', remainingSec: 0, fadeOut, pausePlayback: true });
        return;
      }
      if (mode === 'minutes') {
        const secs = Math.max(60, Math.round(minutes * 60));
        setSleepTimer({ mode: 'minutes', remainingSec: secs, fadeOut, pausePlayback: true });
        pushToast(`Timer de sono ativado para ${minutes} minuto(s).`, 'info');
      } else {
        setSleepTimer({ mode, remainingSec: 0, fadeOut, pausePlayback: true });
        pushToast(
          mode === 'end-of-track'
            ? 'Timer de sono ativado: pausar ao fim desta faixa.'
            : mode === 'end-of-album'
            ? 'Timer de sono ativado: pausar ao fim do álbum.'
            : 'Timer de sono ativado: pausar ao fim da fila.',
          'info'
        );
      }
    },
    [pushToast]
  );

  const cancelSleepTimer = useCallback(() => {
    setSleepTimer((prev) => ({ ...prev, mode: 'off', remainingSec: 0 }));
    pushToast('Timer de sono cancelado.', 'info');
  }, [pushToast]);

  return {
    sleepTimer,
    sleepTimerRef,
    setSleepTimer,
    startSleepTimer,
    cancelSleepTimer,
    abLoop,
    abLoopRef,
    setAbLoop,
    setAbLoopStart,
    setAbLoopEnd,
    clearAbLoop,
    toggleAbLoop,
  };
}
