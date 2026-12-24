import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildShuffledOrder,
  getNextShuffledTrackId,
  hashVaultPin,
  isValidVaultPin,
  reconcileShuffledOrder,
  verifyVaultPin,
} from './vault';

test('isValidVaultPin enforces 4 to 8 numeric digits', () => {
  assert.equal(isValidVaultPin('1234'), true);
  assert.equal(isValidVaultPin('12345678'), true);
  assert.equal(isValidVaultPin('123'), false);
  assert.equal(isValidVaultPin('12ab'), false);
  assert.equal(isValidVaultPin('123456789'), false);
});

test('hashVaultPin and verifyVaultPin validate correct and reject wrong PINs', async () => {
  const { hash, salt } = await hashVaultPin('2580');
  assert.equal(hash.length > 16, true);
  assert.equal(salt.length > 8, true);
  assert.equal(await verifyVaultPin('2580', hash, salt), true);
  assert.equal(await verifyVaultPin('2581', hash, salt), false);
  assert.equal(await verifyVaultPin('2580', undefined, salt), false);
});

test('buildShuffledOrder keeps currentId first and preserves all unique tracks', () => {
  const ids = ['a', 'b', 'c', 'd', 'e'];
  const order = buildShuffledOrder(ids, 'c', () => 0.42);
  assert.equal(order.length, ids.length);
  assert.equal(order[0], 'c');
  assert.deepEqual([...order].sort(), [...ids].sort());
});

test('reconcileShuffledOrder removes deleted tracks and appends new ones without losing existing order', () => {
  const existing = ['c', 'a', 'b'];
  const updatedQueue = ['a', 'c', 'd'];
  const reconciled = reconcileShuffledOrder(existing, updatedQueue, 'c', () => 0);
  assert.deepEqual(reconciled, ['c', 'a', 'd']);
});

test('getNextShuffledTrackId advances through shuffled order without repeating and respects repeat mode', () => {
  const q = ['a', 'b', 'c'];
  const order = ['b', 'c', 'a'];
  assert.equal(getNextShuffledTrackId(q, order, 'b', 'off').nextId, 'c');
  assert.equal(getNextShuffledTrackId(q, order, 'c', 'off').nextId, 'a');
  assert.equal(getNextShuffledTrackId(q, order, 'a', 'off').nextId, null);
  assert.equal(getNextShuffledTrackId(q, order, 'b', 'one').nextId, 'b');
  const wrapped = getNextShuffledTrackId(q, order, 'a', 'all');
  assert.notEqual(wrapped.nextId, 'a');
  assert.equal(wrapped.nextOrder.length, 3);
});
