import { MusicSubTab, NavSection } from '../types/media';

export interface MobileBackStateSnapshot {
  hasModalOverlay: boolean;
  mobileQueueOpen: boolean;
  expandedPlayerOpen: boolean;
  hasActiveDetailSelection: boolean;
  activeSection: NavSection;
  settingsSubPage: string;
  musicSubTab: MusicSubTab;
  nowMs: number;
  lastRootBackMs: number;
}

export type MobileBackOutcome =
  | { type: 'dismiss-overlay' }
  | { type: 'close-queue' }
  | { type: 'collapse-player' }
  | { type: 'close-detail' }
  | { type: 'settings-back-main' }
  | { type: 'goto-section'; section: NavSection }
  | { type: 'goto-music-tab'; tab: MusicSubTab }
  | { type: 'warn-exit'; nextLastRootBackMs: number }
  | { type: 'allow-exit' };

export const MOBILE_ROOT_DOUBLE_BACK_WINDOW_MS = 2000;

/**
 * Pure hierarchical mobile Back button resolver:
 * 1. Open modals / dialogs / pickers / context menus
 * 2. Mobile play queue overlay
 * 3. Expanded full-screen audio player
 * 4. Detail view inside Music hub (playlist, album, artist, folder, genre, smart collection)
 * 5. Secondary settings subpage -> main settings
 * 6. Non-music top section (search, settings, tools, videos, etc.) -> 'musicas'
 * 7. Non-default music sub-tab -> 'para-voce'
 * 8. Root exit guard: warn toast first, confirm exit if pressed again within 2s
 */
export function resolveMobileBackAction(state: MobileBackStateSnapshot): MobileBackOutcome {
  if (state.hasModalOverlay) {
    return { type: 'dismiss-overlay' };
  }
  if (state.mobileQueueOpen) {
    return { type: 'close-queue' };
  }
  if (state.expandedPlayerOpen) {
    return { type: 'collapse-player' };
  }
  if (state.hasActiveDetailSelection) {
    return { type: 'close-detail' };
  }
  if (state.activeSection === 'configuracoes' && state.settingsSubPage && state.settingsSubPage !== 'main') {
    return { type: 'settings-back-main' };
  }
  if (state.activeSection !== 'musicas') {
    return { type: 'goto-section', section: 'musicas' };
  }
  if (state.musicSubTab !== 'para-voce') {
    return { type: 'goto-music-tab', tab: 'para-voce' };
  }
  if (state.lastRootBackMs > 0 && state.nowMs - state.lastRootBackMs <= MOBILE_ROOT_DOUBLE_BACK_WINDOW_MS) {
    return { type: 'allow-exit' };
  }
  return { type: 'warn-exit', nextLastRootBackMs: state.nowMs };
}
