import test from 'node:test';
import assert from 'node:assert/strict';
import {
  exportLyricsToLrc,
  formatLrcTimestamp,
  getActiveLyricIndex,
  parseLyrics,
  parseLyricsDocument,
} from './lyrics';

test('parseLyrics parses timed LRC lines chronologically and extracts metadata headers', () => {
  const raw = `[ti:Nocturne]\n[ar:Nexus]\n[al:Velvet]\n[offset:250]\n[00:12.50] Second line\n[00:05.00] First line\n[01:02.100] Third line`;
  const doc = parseLyricsDocument(raw);
  assert.equal(doc.metadata.title, 'Nocturne');
  assert.equal(doc.metadata.artist, 'Nexus');
  assert.equal(doc.metadata.album, 'Velvet');
  assert.equal(doc.metadata.offsetMs, 250);
  assert.equal(doc.hasTimedLines, true);

  assert.equal(doc.lines.length, 3);
  assert.equal(doc.lines[0].text, 'First line');
  assert.equal(doc.lines[0].timeSec, 5);
  assert.equal(doc.lines[1].text, 'Second line');
  assert.equal(doc.lines[1].timeSec, 12.5);
  assert.equal(doc.lines[2].text, 'Third line');
  assert.equal(doc.lines[2].timeSec, 62.1);
});

test('parseLyricsDocument handles unsynced plain lyrics cleanly', () => {
  const doc = parseLyricsDocument('Line one\nLine two\nLine three');
  assert.equal(doc.hasTimedLines, false);
  assert.equal(doc.lines.length, 3);
  assert.equal(doc.lines[1].timeSec, null);
});

test('getActiveLyricIndex tracks active line with positive/negative offset', () => {
  const lines = parseLyrics(`[00:04.00] Alpha\n[00:10.00] Beta\n[00:20.00] Gamma`);
  assert.equal(getActiveLyricIndex(lines, 2, 0), -1);
  assert.equal(getActiveLyricIndex(lines, 4.1, 0), 0);
  assert.equal(getActiveLyricIndex(lines, 10.5, 0), 1);
  assert.equal(getActiveLyricIndex(lines, 9.0, 1.5), 1);
});

test('exportLyricsToLrc round-trips sorted lines cleanly', () => {
  const lines = [
    { id: 2, timeSec: 12.5, text: 'Chorus' },
    { id: 1, timeSec: 5.25, text: 'Verse one' },
  ];
  const exported = exportLyricsToLrc(lines, 'Track', 'Artist', 'Album', 100);
  assert.ok(exported.includes('[al:Album]'));
  assert.ok(exported.includes('[offset:100]'));
  assert.ok(exported.indexOf('[00:05.25]') < exported.indexOf('[00:12.50]'));
  assert.ok(exported.includes(formatLrcTimestamp(12.5)));
});
