import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildLyricsSearchLinks,
  evaluatePastedLyricsSuspicion,
  fetchLyricsFromLrclib,
  findIndexedLyrics,
  getLyricsHistory,
  indexTrackLyrics,
} from './lyricsIndex';

function installMockLocalStorage() {
  const store = new Map<string, string>();
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (k: string) => store.get(k) ?? null,
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    removeItem: (k: string) => {
      store.delete(k);
    },
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };
}

test('buildLyricsSearchLinks creates encoded Google, Genius and Vagalume URLs', () => {
  const links = buildLyricsSearchLinks('Mr.Kitty', 'After Dark');
  assert.ok(links.googleUrl.includes('Mr.Kitty'));
  assert.ok(links.googleUrl.includes('After%20Dark'));
  assert.ok(links.geniusUrl.includes('genius.com/search'));
  assert.ok(links.vagalumeUrl.includes('vagalume.com.br/search.php'));
});

test('evaluatePastedLyricsSuspicion warns on short or noisy pastes', () => {
  const shortRes = evaluatePastedLyricsSuspicion('oi');
  assert.equal(shortRes.suspicious, true);

  const htmlRes = evaluatePastedLyricsSuspicion('https://example.com/lyrics');
  assert.equal(htmlRes.suspicious, true);

  const validRes = evaluatePastedLyricsSuspicion(
    'I see you standing in the shadows\nWaiting for the night to fall\nEchoes through the silent hallway\nHolding onto memories of all'
  );
  assert.equal(validRes.suspicious, false);
});

test('indexTrackLyrics and findIndexedLyrics match within +/- 2 seconds duration tolerance', () => {
  installMockLocalStorage();
  const sampleLrc = '[00:01.00] Line one\n[00:05.00] Line two';
  indexTrackLyrics('Mareux', 'The Perfect Girl', 194, sampleLrc);

  const exact = findIndexedLyrics('Mareux', 'The Perfect Girl', 194);
  assert.ok(exact);
  assert.equal(exact?.lyrics, sampleLrc);

  const withinTolerance = findIndexedLyrics('mareux', 'the perfect girl', 195.8);
  assert.ok(withinTolerance);

  const outsideTolerance = findIndexedLyrics('Mareux', 'The Perfect Girl', 210);
  assert.equal(outsideTolerance, undefined);
});

test('fetchLyricsFromLrclib prefers synced LRC, persists cache/history, and rejects wrong matches', async () => {
  installMockLocalStorage();

  const mockFetch: typeof fetch = async (input) => {
    const url = String(input);
    if (url.includes('/api/get')) {
      return new Response(JSON.stringify({ message: 'Not found' }), { status: 404 });
    }
    if (url.includes('/api/search')) {
      return new Response(
        JSON.stringify([
          {
            trackName: 'Completely Wrong Song',
            artistName: 'Random Artist',
            duration: 180,
            syncedLyrics: '[00:01.00] Wrong lyrics',
          },
          {
            trackName: 'Midnight City',
            artistName: 'M83',
            duration: 244,
            plainLyrics: 'Waiting in a car\nWaiting for a ride in the dark',
            syncedLyrics: null,
          },
          {
            trackName: 'Midnight City',
            artistName: 'M83',
            duration: 243,
            syncedLyrics: '[00:10.00] Waiting in a car\n[00:14.00] Waiting for a ride in the dark',
            plainLyrics: 'Plain version',
          },
        ]),
        { status: 200 }
      );
    }
    return new Response('{}', { status: 500 });
  };

  const first = await fetchLyricsFromLrclib(
    { title: 'Midnight City', artist: 'M83', durationSec: 243 },
    mockFetch
  );
  assert.equal(first.status, 'found');
  assert.equal(first.synced, true);
  assert.equal(first.source, 'lrclib');
  assert.ok(first.lyrics?.includes('[00:10.00]'));

  // Subsequent lookup hits offline cache without network
  const cached = await fetchLyricsFromLrclib(
    { title: 'Midnight City', artist: 'M83', durationSec: 243 },
    async () => {
      throw new Error('Should not fetch when cached');
    }
  );
  assert.equal(cached.status, 'found');
  assert.equal(cached.source, 'cache');

  const history = getLyricsHistory(10);
  assert.ok(history.some((h) => h.titleDisplay === 'Midnight City' && h.source === 'lrclib'));

  // Instrumental detection persists negative/instrumental status
  const instRes = await fetchLyricsFromLrclib(
    { title: 'Clair de Lune', artist: 'Debussy', durationSec: 300 },
    async (input) => {
      const url = String(input);
      if (url.includes('/api/get')) {
        return new Response(
          JSON.stringify({
            trackName: 'Clair de Lune',
            artistName: 'Debussy',
            duration: 300,
            instrumental: true,
          }),
          { status: 200 }
        );
      }
      return new Response('[]', { status: 200 });
    }
  );
  assert.equal(instRes.status, 'instrumental');
});

