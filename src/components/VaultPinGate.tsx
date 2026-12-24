import React, { useState } from 'react';
import { Delete, KeyRound, Lock, LockOpen, ShieldCheck } from 'lucide-react';
import { hashVaultPin, isValidVaultPin, verifyVaultPin } from '../utils/vault';

interface VaultPinGateProps {
  hasPin: boolean;
  pinHash?: string;
  pinSalt?: string;
  unlocked: boolean;
  onSavePin: (hash: string, salt: string) => void;
  onRemovePin: () => void;
  onUnlock: () => void;
  onLock: () => void;
  onNotify: (msg: string, tone: 'success' | 'error' | 'info') => void;
}

/**
 * Private Vault PIN gate (Lark Player parity): protects hidden folders and hidden tracks
 * with a salted SHA-256 PIN stored locally on device.
 */
export const VaultPinGate: React.FC<VaultPinGateProps> = ({
  hasPin,
  pinHash,
  pinSalt,
  unlocked,
  onSavePin,
  onRemovePin,
  onUnlock,
  onLock,
  onNotify,
}) => {
  const [pinInput, setPinInput] = useState('');
  const [confirmInput, setConfirmInput] = useState('');
  const [mode, setMode] = useState<'unlock' | 'setup' | 'change'>(hasPin ? 'unlock' : 'setup');
  const [error, setError] = useState<string | null>(null);

  const appendDigit = (digit: string) => {
    setError(null);
    if (mode === 'setup' && pinInput.length >= 6 && confirmInput.length < 6) {
      setConfirmInput((p) => p + digit);
      return;
    }
    if (pinInput.length < 6) setPinInput((p) => p + digit);
  };

  const handleSubmit = async () => {
    setError(null);
    if (mode === 'unlock') {
      const ok = await verifyVaultPin(pinInput, pinHash, pinSalt);
      if (ok) {
        setPinInput('');
        onUnlock();
        onNotify('Cofre privado desbloqueado.', 'success');
      } else {
        setError('PIN incorreto. Tente novamente.');
        setPinInput('');
      }
      return;
    }

    if (!isValidVaultPin(pinInput)) {
      setError('Use entre 4 e 8 números para o PIN.');
      return;
    }
    if (confirmInput && confirmInput !== pinInput) {
      setError('Os dois PINs não coincidem.');
      setConfirmInput('');
      return;
    }
    const { hash, salt } = await hashVaultPin(pinInput);
    onSavePin(hash, salt);
    setPinInput('');
    setConfirmInput('');
    setMode('unlock');
    onUnlock();
    onNotify('PIN do cofre privado salvo!', 'success');
  };

  if (hasPin && unlocked) {
    return (
      <div
        className="rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-2 border"
        style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border-subtle)' }}
      >
        <div className="flex items-center gap-2 text-xs">
          <LockOpen className="w-4 h-4" style={{ color: 'var(--nm-success)' }} />
          <span className="font-semibold">Cofre privado desbloqueado</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setMode('setup');
              setPinInput('');
              setConfirmInput('');
            }}
            className="px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer"
            style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-text-secondary)' }}
          >
            Trocar PIN
          </button>
          <button
            type="button"
            onClick={() => {
              onRemovePin();
              onNotify('PIN removido do cofre privado.', 'info');
            }}
            className="px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer"
            style={{ borderColor: 'var(--nm-border-subtle)', color: 'var(--nm-error)' }}
          >
            Remover PIN
          </button>
          <button
            type="button"
            onClick={onLock}
            className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
            style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
          >
            <Lock className="w-3 h-3" />
            Bloquear
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="rounded-2xl p-5 flex flex-col items-center gap-4 border"
      style={{ backgroundColor: 'var(--nm-surface)', borderColor: 'var(--nm-border)' }}
    >
      <div
        className="w-12 h-12 rounded-2xl flex items-center justify-center"
        style={{ backgroundColor: 'var(--nm-accent-soft)', color: 'var(--nm-accent-bright)' }}
      >
        {hasPin ? <Lock className="w-6 h-6" /> : <ShieldCheck className="w-6 h-6" />}
      </div>

      <div className="text-center max-w-xs">
        <h3 className="text-sm font-bold">
          {mode === 'unlock' ? 'Pasta Privada Protegida' : 'Proteger Pasta Privada com PIN'}
        </h3>
        <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--nm-text-secondary)' }}>
          {mode === 'unlock'
            ? 'Digite seu PIN numérico para visualizar e reproduzir faixas e pastas ocultas.'
            : 'Defina um PIN de 4 a 6 dígitos (armazenado com hash SHA-256 local) para bloquear suas mídias privadas.'}
        </p>
      </div>

      <div className="flex items-center gap-2.5 py-1">
        {Array.from({ length: Math.max(4, pinInput.length) }).map((_, i) => (
          <span
            key={i}
            className="w-3.5 h-3.5 rounded-full border transition-all"
            style={{
              backgroundColor: i < pinInput.length ? 'var(--nm-accent-bright)' : 'transparent',
              borderColor: i < pinInput.length ? 'var(--nm-accent-bright)' : 'var(--nm-border)',
            }}
          />
        ))}
      </div>

      {error && (
        <p className="text-xs font-medium" style={{ color: 'var(--nm-error)' }}>
          {error}
        </p>
      )}

      {/* Numeric Keypad */}
      <div className="grid grid-cols-3 gap-2 w-full max-w-[240px]">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => appendDigit(d)}
            className="h-12 rounded-xl text-base font-bold cursor-pointer active:scale-95 transition-transform"
            style={{ backgroundColor: 'var(--nm-surface-elevated)', color: 'var(--nm-text)' }}
          >
            {d}
          </button>
        ))}
        <button
          type="button"
          aria-label="Limpar PIN"
          onClick={() => {
            setPinInput('');
            setConfirmInput('');
            setError(null);
          }}
          className="h-12 rounded-xl text-[11px] font-semibold cursor-pointer"
          style={{ backgroundColor: 'var(--nm-surface-muted)', color: 'var(--nm-text-secondary)' }}
        >
          Limpar
        </button>
        <button
          type="button"
          onClick={() => appendDigit('0')}
          className="h-12 rounded-xl text-base font-bold cursor-pointer active:scale-95 transition-transform"
          style={{ backgroundColor: 'var(--nm-surface-elevated)', color: 'var(--nm-text)' }}
        >
          0
        </button>
        <button
          type="button"
          aria-label="Apagar dígito"
          onClick={() => setPinInput((p) => p.slice(0, -1))}
          className="h-12 rounded-xl flex items-center justify-center cursor-pointer"
          style={{ backgroundColor: 'var(--nm-surface-muted)', color: 'var(--nm-text-secondary)' }}
        >
          <Delete className="w-4 h-4" />
        </button>
      </div>

      <button
        type="button"
        disabled={pinInput.length < 4}
        onClick={() => void handleSubmit()}
        className="w-full max-w-[240px] min-h-[44px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
        style={{ backgroundColor: 'var(--nm-accent)', color: 'var(--nm-accent-btn-text)' }}
      >
        <KeyRound className="w-4 h-4" />
        {mode === 'unlock' ? 'Desbloquear Cofre' : 'Salvar PIN e Proteger'}
      </button>
    </div>
  );
};
