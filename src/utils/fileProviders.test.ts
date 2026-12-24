import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AndroidFileProvider,
  createActiveFileProvider,
  getPlatformCapabilities,
  getSyncMethodDescription,
  IOSFileProvider,
} from '../services/fileProviders';

test('getPlatformCapabilities defaults cleanly to Web without window or Capacitor bridge', () => {
  const originalWindow = globalThis.window;
  try {
    // @ts-expect-error test environment cleanup
    delete globalThis.window;
    const caps = getPlatformCapabilities();
    assert.equal(caps.platform, 'web');
    assert.equal(caps.isCapacitorNative, false);
    assert.equal(caps.hasMediaStoreBridge, false);
    assert.equal(caps.hasSAFPersistentUri, false);
    assert.equal(caps.hasIOSShareExtension, false);
  } finally {
    globalThis.window = originalWindow;
  }
});

test('AndroidFileProvider detects Capacitor MediaStore/SAF bridge and executes incremental scan', async () => {
  const originalWindow = globalThis.window;
  const originalFetch = globalThis.fetch;
  try {
    (globalThis as unknown as { window: Record<string, unknown> }).window = {
      Capacitor: {
        isNativePlatform: () => true,
        getPlatform: () => 'android',
        convertFileSrc: (u: string) => `https://localhost/_capacitor_file_${encodeURIComponent(u)}`,
        Plugins: {
          MediaStore: {
            scanAudio: async () => ({
              tracks: [
                {
                  uri: 'content://media/external/audio/media/42',
                  displayName: 'nocturne.flac',
                  relativePath: 'Music/Dark/nocturne.flac',
                  mimeType: 'audio/flac',
                  sizeBytes: 120000,
                },
              ],
            }),
            queryChangedMedia: async ({ sinceEpochSec }: { sinceEpochSec: number }) => ({
              addedOrModified: sinceEpochSec > 0 ? [] : [
                {
                  uri: 'content://media/external/audio/media/42',
                  displayName: 'nocturne.flac',
                  sizeBytes: 120000,
                },
              ],
              removedUris: ['content://media/external/audio/media/7'],
            }),
            openSafDirectory: async () => ({
              uri: 'content://com.android.externalstorage.documents/tree/primary%3AMusic',
              folderName: 'Music',
              persisted: true,
              entries: [
                {
                  uri: 'content://com.android.externalstorage.documents/document/1',
                  displayName: 'velvet.mp3',
                  relativePath: 'Music/velvet.mp3',
                  mimeType: 'audio/mpeg',
                  sizeBytes: 128,
                },
              ],
            }),
            persistSafTreeUri: async () => ({ persisted: true }),
            setAsRingtone: async () => ({ granted: false, reason: 'WRITE_SETTINGS' }),
          },
        },
      },
    };

    globalThis.fetch = async () =>
      new Response(new Uint8Array([0x49, 0x44, 0x33, 0x04]), {
        status: 200,
        headers: { 'Content-Type': 'audio/mpeg' },
      });

    const caps = getPlatformCapabilities();
    assert.equal(caps.platform, 'android-capacitor');
    assert.equal(caps.hasMediaStoreBridge, true);
    assert.equal(caps.hasSAFPersistentUri, true);

    const provider = createActiveFileProvider();
    assert.ok(provider instanceof AndroidFileProvider);

    const safRes = await provider.pickDirectory();
    assert.equal(safRes.folderName, 'Music');
    assert.equal(safRes.files.length, 1);
    assert.equal(safRes.files[0].name, 'velvet.mp3');

    const delta = await provider.syncMediaStoreIncremental(0);
    assert.equal(delta.addedOrModified.length, 1);
    assert.deepEqual(delta.removedUris, ['content://media/external/audio/media/7']);

    const fullScan = await provider.scanDeviceMediaLibrary();
    assert.equal(fullScan.tracks.length, 1);
  } finally {
    globalThis.window = originalWindow;
    globalThis.fetch = originalFetch;
  }
});

test('IOSFileProvider invokes DocumentPicker and ShareExtension inbox bridges cleanly', async () => {
  const originalWindow = globalThis.window;
  const originalFetch = globalThis.fetch;
  try {
    (globalThis as unknown as { window: Record<string, unknown> }).window = {
      Capacitor: {
        isNativePlatform: () => true,
        getPlatform: () => 'ios',
        convertFileSrc: (p: string) => `capacitor://localhost/_capacitor_file_${p}`,
        Plugins: {
          DocumentPicker: {
            pickDocuments: async () => ({
              urls: [
                {
                  localPath: '/var/mobile/NexusInbox/aria.m4a',
                  fileName: 'aria.m4a',
                  mimeType: 'audio/mp4',
                  sizeBytes: 64,
                },
              ],
            }),
            getSharedExtensionInbox: async () => ({
              files: [
                {
                  localPath: '/var/mobile/AppGroup/SharedMediaInbox/clip.mp4',
                  fileName: 'clip.mp4',
                  mimeType: 'video/mp4',
                  sizeBytes: 256,
                },
              ],
            }),
          },
        },
      },
    };

    globalThis.fetch = async () =>
      new Response(new Uint8Array([0x00, 0x00, 0x00, 0x18]), {
        status: 200,
        headers: { 'Content-Type': 'audio/mp4' },
      });

    const caps = getPlatformCapabilities();
    assert.equal(caps.platform, 'ios-capacitor');
    assert.equal(caps.hasIOSShareExtension, true);

    const provider = createActiveFileProvider();
    assert.ok(provider instanceof IOSFileProvider);

    const picked = await provider.pickFiles();
    assert.equal(picked.files.length, 1);
    assert.equal(picked.files[0].name, 'aria.m4a');

    const inbox = await provider.importSharedExtensionInbox();
    assert.equal(inbox.files.length, 1);
    assert.equal(inbox.files[0].name, 'clip.mp4');

    const desc = getSyncMethodDescription('ios-capacitor');
    assert.ok(desc.badge.includes('iOS'));
  } finally {
    globalThis.window = originalWindow;
    globalThis.fetch = originalFetch;
  }
});
