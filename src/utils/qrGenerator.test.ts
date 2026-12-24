import assert from 'node:assert/strict';
import test from 'node:test';
import { generateQrMatrix } from './qrGenerator';

test('generateQrMatrix produces valid square QR matrix with finder patterns', () => {
  const matrix = generateQrMatrix('http://localhost:3000/?transfer=482910');
  assert.ok(matrix.length >= 25);
  assert.equal(matrix.length, matrix[0].length);
  // Top-left 7x7 finder outer ring must be dark
  for (let i = 0; i < 7; i++) {
    assert.equal(matrix[0][i], true);
    assert.equal(matrix[6][i], true);
    assert.equal(matrix[i][0], true);
    assert.equal(matrix[i][6], true);
  }
  // Center 3x3 of top-left finder must be dark
  assert.equal(matrix[3][3], true);
});
