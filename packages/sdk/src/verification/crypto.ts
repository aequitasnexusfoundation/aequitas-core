/**
 * Native WebCrypto SHA-256 Helper Function (Zero External Dependencies)
 * Supports browser, Node.js (v18+), and Edge Runtime environments.
 */

/**
 * Computes a 0x-prefixed 32-byte SHA-256 hex digest for given data.
 * @param data ArrayBuffer, Uint8Array, or UTF-8 string to hash
 * @returns 0x-prefixed lowercase SHA-256 hex string
 */
export async function computeSha256Hex(
  data: ArrayBuffer | Uint8Array | string
): Promise<string> {
  let buffer: ArrayBuffer;
  if (typeof data === 'string') {
    buffer = new TextEncoder().encode(data).buffer;
  } else if (data instanceof Uint8Array) {
    const bytes = new Uint8Array(data.byteLength);
    bytes.set(data);
    buffer = bytes.buffer;
  } else {
    buffer = data;
  }

  const cryptoSubtle = globalThis.crypto?.subtle;
  if (!cryptoSubtle) {
    throw new Error('WebCrypto API (crypto.subtle) is not available in this environment.');
  }

  const hashBuffer = await cryptoSubtle.digest('SHA-256', buffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return '0x' + hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Validates whether a given string is a valid 0x-prefixed 32-byte SHA-256 hash format.
 * @param hash String to validate
 */
export function isValidSha256Hash(hash: string): boolean {
  return /^0x[a-fA-F0-9]{64}$/.test(hash);
}

/**
 * Computes an anonymous vote receipt hash: SHA-256(referendumId + voterSalt + voteChoice)
 */
export async function computeVoteReceiptHash(
  referendumId: number,
  voterSalt: string,
  voteType: string
): Promise<string> {
  const payload = `${referendumId}:${voterSalt}:${voteType}`;
  return computeSha256Hex(payload);
}
