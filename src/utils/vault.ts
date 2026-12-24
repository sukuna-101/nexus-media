/**
 * Zero-dependency helpers for Private Vault PIN hashing (salted SHA-256)
 * and persistent Fisher-Yates shuffle queue management (no repeat until cycle completes).
 */

export async function hashVaultPin(pin: string, salt?: string): Promise<{ hash: string; salt: string }> {
  const cleanPin = pin.trim();
  const effectiveSalt =
    salt ||
    (() => {
      const bytes = new Uint8Array(12);
      if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
        crypto.getRandomValues(bytes);
      } else {
        for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
      }
      return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    })();

  const input = `nexus-vault-v1:${effectiveSalt}:${cleanPin}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
    return { hash: hex, salt: effectiveSalt };
  }

  // Fallback non-cryptographic hash only if WebCrypto is completely absent (e.g. insecure context)
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  const fallback =
    ((h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0')).repeat(2);
  return { hash: fallback, salt: effectiveSalt };
}

export async function verifyVaultPin(
  pin: string,
  expectedHash?: string,
  expectedSalt?: string
): Promise<boolean> {
  if (!expectedHash || !expectedSalt) return false;
  const { hash } = await hashVaultPin(pin, expectedSalt);
  if (hash.length !== expectedHash.length) return false;
  let diff = 0;
  for (let i = 0; i < hash.length; i++) {
    diff |= hash.charCodeAt(i) ^ expectedHash.charCodeAt(i);
  }
  return diff === 0;
}

export function isValidVaultPin(pin: string): boolean {
  return /^\d{4,8}$/.test(pin.trim());
}

/**
 * Generates a deterministic/random Fisher-Yates shuffle order keeping `currentId` first
 * so toggling shuffle never replays or abruptly interrupts the current track.
 */
export function buildShuffledOrder(
  queueIds: string[],
  currentId?: string | null,
  rng: () => number = Math.random
): string[] {
  const unique = Array.from(new Set(queueIds));
  if (unique.length <= 1) return unique;

  const rest = currentId && unique.includes(currentId) ? unique.filter((id) => id !== currentId) : [...unique];
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return currentId && unique.includes(currentId) ? [currentId, ...rest] : rest;
}

/**
 * Reconciles a persisted shuffle order against the current queue when tracks are added/removed.
 */
export function reconcileShuffledOrder(
  existingOrder: string[],
  queueIds: string[],
  currentId?: string | null,
  rng: () => number = Math.random
): string[] {
  const queueSet = new Set(queueIds);
  const kept = existingOrder.filter((id) => queueSet.has(id));
  const keptSet = new Set(kept);
  const added = queueIds.filter((id) => !keptSet.has(id));

  if (added.length === 0 && kept.length === queueIds.length) {
    return kept;
  }

  for (let i = added.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [added[i], added[j]] = [added[j], added[i]];
  }

  if (kept.length === 0) {
    return buildShuffledOrder(queueIds, currentId, rng);
  }
  return [...kept, ...added];
}

export function getNextShuffledTrackId(
  queueIds: string[],
  shuffleOrder: string[],
  currentId: string | null,
  repeat: 'off' | 'all' | 'one'
): { nextId: string | null; nextOrder: string[] } {
  if (queueIds.length === 0) return { nextId: null, nextOrder: [] };
  if (repeat === 'one' && currentId && queueIds.includes(currentId)) {
    return { nextId: currentId, nextOrder: shuffleOrder };
  }

  const order = reconcileShuffledOrder(shuffleOrder, queueIds, currentId);
  const idx = currentId ? order.indexOf(currentId) : -1;

  if (idx >= 0 && idx + 1 < order.length) {
    return { nextId: order[idx + 1], nextOrder: order };
  }
  if (idx === -1 && order.length > 0) {
    return { nextId: order[0], nextOrder: order };
  }
  if (repeat === 'all') {
    const reshuffled = buildShuffledOrder(queueIds, undefined);
    if (reshuffled.length > 1 && reshuffled[0] === currentId) {
      [reshuffled[0], reshuffled[1]] = [reshuffled[1], reshuffled[0]];
    }
    return { nextId: reshuffled[0] ?? null, nextOrder: reshuffled };
  }
  return { nextId: null, nextOrder: order };
}
