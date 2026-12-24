/**
 * Safe bridge to optional native Android Capacitor plugins:
 * - NexusPlayback (Foreground Media Service + Home Screen Widget sync + Battery optimization helper)
 * - NexusOverlay (SYSTEM_ALERT_WINDOW floating lyrics / mini video popup)
 * - MediaStore (Ringtone writer & MediaStore sync)
 *
 * All methods gracefully no-op on Web/PWA or when native plugins are not installed.
 */

interface NativePlaybackPlugin {
  updatePlaybackState?(opts: {
    title: string;
    artist: string;
    album?: string;
    coverUrl?: string;
    isPlaying: boolean;
    positionSec: number;
    durationSec: number;
  }): Promise<void>;
  requestBatteryOptimizationExemption?(): Promise<{ requested: boolean; alreadyIgnoring?: boolean }>;
  isIgnoringBatteryOptimizations?(): Promise<{ ignoring: boolean }>;
  refreshWidgets?(): Promise<void>;
}

interface NativeOverlayPlugin {
  canDrawOverlays?(): Promise<{ granted: boolean }>;
  requestOverlayPermission?(): Promise<{ requested: boolean }>;
  showFloatingLyrics?(opts: { text: string; title?: string; artist?: string }): Promise<{ shown: boolean }>;
  updateFloatingLyrics?(opts: { text: string }): Promise<void>;
  hideFloatingLyrics?(): Promise<void>;
}

function getCapPlugin<T>(name: string): T | null {
  if (typeof window === 'undefined') return null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const cap = (window as any).Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  const plugin = cap.Plugins?.[name];
  return plugin ? (plugin as T) : null;
}

export function isNativeAndroidRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const cap = (window as any).Capacitor;
  return Boolean(cap?.isNativePlatform?.() && cap?.getPlatform?.() === 'android');
}

export async function syncNativePlaybackAndWidgets(payload: {
  title: string;
  artist: string;
  album?: string;
  coverUrl?: string;
  isPlaying: boolean;
  positionSec: number;
  durationSec: number;
}): Promise<void> {
  const plugin = getCapPlugin<NativePlaybackPlugin>('NexusPlayback');
  if (!plugin?.updatePlaybackState) return;
  try {
    await plugin.updatePlaybackState(payload);
  } catch {
    // Never interrupt JS audio playback if native widget/service call fails
  }
}

export async function requestNativeBatteryExemption(): Promise<{ supported: boolean; requested: boolean; alreadyIgnoring?: boolean }> {
  const plugin = getCapPlugin<NativePlaybackPlugin>('NexusPlayback');
  if (!plugin?.requestBatteryOptimizationExemption) {
    return { supported: false, requested: false };
  }
  try {
    const res = await plugin.requestBatteryOptimizationExemption();
    return { supported: true, requested: Boolean(res?.requested), alreadyIgnoring: res?.alreadyIgnoring };
  } catch {
    return { supported: true, requested: false };
  }
}

export async function checkNativeOverlayPermission(): Promise<{ supported: boolean; granted: boolean }> {
  const plugin = getCapPlugin<NativeOverlayPlugin>('NexusOverlay');
  if (!plugin?.canDrawOverlays) return { supported: false, granted: false };
  try {
    const res = await plugin.canDrawOverlays();
    return { supported: true, granted: Boolean(res?.granted) };
  } catch {
    return { supported: true, granted: false };
  }
}

export async function requestNativeOverlayPermission(): Promise<boolean> {
  const plugin = getCapPlugin<NativeOverlayPlugin>('NexusOverlay');
  if (!plugin?.requestOverlayPermission) return false;
  try {
    const res = await plugin.requestOverlayPermission();
    return Boolean(res?.requested);
  } catch {
    return false;
  }
}

export async function syncNativeFloatingLyrics(text: string, title?: string, artist?: string): Promise<void> {
  const plugin = getCapPlugin<NativeOverlayPlugin>('NexusOverlay');
  if (!plugin) return;
  try {
    if (!text) {
      await plugin.hideFloatingLyrics?.();
    } else if (title) {
      await plugin.showFloatingLyrics?.({ text, title, artist });
    } else {
      await plugin.updateFloatingLyrics?.({ text });
    }
  } catch {
    // Ignore overlay failure
  }
}

export async function setNativeTrackAsRingtone(uri?: string): Promise<{ supported: boolean; granted: boolean; reason?: string }> {
  if (!uri) return { supported: false, granted: false, reason: 'URI nativa não disponível para este arquivo.' };
  const plugin = getCapPlugin<{ setAsRingtone?: (opts: { uri: string }) => Promise<{ granted: boolean; reason?: string }> }>('MediaStore');
  if (!plugin?.setAsRingtone) {
    return { supported: false, granted: false, reason: 'Definição automática disponível no APK Android.' };
  }
  try {
    const res = await plugin.setAsRingtone({ uri });
    return { supported: true, granted: Boolean(res?.granted), reason: res?.reason };
  } catch (err) {
    return {
      supported: true,
      granted: false,
      reason: err instanceof Error ? err.message : 'Falha ao definir toque no sistema.',
    };
  }
}
