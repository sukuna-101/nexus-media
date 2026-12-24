import test from 'node:test';
import assert from 'node:assert/strict';
import { MOBILE_ROOT_DOUBLE_BACK_WINDOW_MS, resolveMobileBackAction } from './mobileBackStack';

const baseState = {
  hasModalOverlay: false,
  mobileQueueOpen: false,
  expandedPlayerOpen: false,
  hasActiveDetailSelection: false,
  activeSection: 'musicas' as const,
  settingsSubPage: 'main',
  musicSubTab: 'para-voce' as const,
  nowMs: 10000,
  lastRootBackMs: 0,
};

test('resolveMobileBackAction unwinds layers in strict priority order', () => {
  assert.deepEqual(
    resolveMobileBackAction({
      ...baseState,
      hasModalOverlay: true,
      mobileQueueOpen: true,
      expandedPlayerOpen: true,
    }),
    { type: 'dismiss-overlay' }
  );

  assert.deepEqual(
    resolveMobileBackAction({
      ...baseState,
      mobileQueueOpen: true,
      expandedPlayerOpen: true,
    }),
    { type: 'close-queue' }
  );

  assert.deepEqual(
    resolveMobileBackAction({
      ...baseState,
      expandedPlayerOpen: true,
      hasActiveDetailSelection: true,
    }),
    { type: 'collapse-player' }
  );

  assert.deepEqual(
    resolveMobileBackAction({
      ...baseState,
      hasActiveDetailSelection: true,
      musicSubTab: 'albuns',
    }),
    { type: 'close-detail' }
  );

  assert.deepEqual(
    resolveMobileBackAction({
      ...baseState,
      activeSection: 'configuracoes',
      settingsSubPage: 'scan',
    }),
    { type: 'settings-back-main' }
  );

  assert.deepEqual(
    resolveMobileBackAction({
      ...baseState,
      activeSection: 'configuracoes',
      settingsSubPage: 'main',
    }),
    { type: 'goto-section', section: 'musicas' }
  );

  assert.deepEqual(
    resolveMobileBackAction({
      ...baseState,
      musicSubTab: 'playlists',
    }),
    { type: 'goto-music-tab', tab: 'para-voce' }
  );
});

test('resolveMobileBackAction requires double back within 2s at mobile root', () => {
  const first = resolveMobileBackAction({ ...baseState, nowMs: 5000, lastRootBackMs: 0 });
  assert.deepEqual(first, { type: 'warn-exit', nextLastRootBackMs: 5000 });

  const secondInWindow = resolveMobileBackAction({
    ...baseState,
    nowMs: 5000 + MOBILE_ROOT_DOUBLE_BACK_WINDOW_MS - 100,
    lastRootBackMs: 5000,
  });
  assert.deepEqual(secondInWindow, { type: 'allow-exit' });

  const secondExpired = resolveMobileBackAction({
    ...baseState,
    nowMs: 5000 + MOBILE_ROOT_DOUBLE_BACK_WINDOW_MS + 500,
    lastRootBackMs: 5000,
  });
  assert.deepEqual(secondExpired, {
    type: 'warn-exit',
    nextLastRootBackMs: 5000 + MOBILE_ROOT_DOUBLE_BACK_WINDOW_MS + 500,
  });
});
