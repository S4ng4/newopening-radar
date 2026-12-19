/**
 * Client-side password verification for Pro Demo access.
 * Uses SHA-256 (Web Crypto API with a pure-JS fallback) so the raw password
 * is not stored in plaintext in the repository.
 */

export const PRO_PASSWORD_HASH = '1379da5b1535664672e7a5288ef105fce03f6b32c2f12526970c34b23a9b2ad6';

/**
 * Pure-JS SHA-256 fallback (for environments without crypto.subtle, e.g. non-secure HTTP origins).
 */
function sha256Fallback(ascii) {
  const rightRotate = (value, amount) => (value >>> amount) | (value << (32 - amount));
  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  let result = '';

  const words = [];
  const bytes = new TextEncoder().encode(ascii);
  const asciiBitLength = bytes.length * 8;

  const hash = [];
  const k = [];
  let primeCounter = 0;
  const isComposite = {};

  for (let candidate = 2; primeCounter < 64; candidate += 1) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) isComposite[i] = candidate;
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
      primeCounter += 1;
    }
  }

  const padded = new Uint8Array(bytes.length + 1);
  padded.set(bytes);
  padded[bytes.length] = 0x80;

  let zeroPadLen = padded.length;
  while ((zeroPadLen % 64) !== 56) zeroPadLen += 1;

  const msg = new Uint8Array(zeroPadLen + 8);
  msg.set(padded);

  const highBits = Math.floor(asciiBitLength / maxWord);
  const lowBits = asciiBitLength >>> 0;
  const view = new DataView(msg.buffer);
  view.setUint32(zeroPadLen, highBits, false);
  view.setUint32(zeroPadLen + 4, lowBits, false);

  for (let i = 0; i < msg.length; i += 4) {
    words.push(view.getUint32(i, false));
  }

  for (let j = 0; j < words.length;) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash.slice(0);

    for (let i = 0; i < 64; i += 1) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];

      const a = hash[0];
      const e = hash[4];
      const temp1 =
        hash[7] +
        (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
        ((e & hash[5]) ^ (~e & hash[6])) +
        k[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] +
                (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                w[i - 7] +
                (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
              0);

      const temp2 =
        (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
        ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));

      hash.unshift((temp1 + temp2) | 0);
      hash[4] = (hash[4] + temp1) | 0;
      hash.pop();
    }

    for (let i = 0; i < 8; i += 1) {
      hash[i] = (hash[i] + oldHash[i]) | 0;
    }
  }

  for (let i = 0; i < 8; i += 1) {
    for (let j = 3; j + 1; j -= 1) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

/**
 * Compute lowercase hex SHA-256 digest of a UTF-8 string.
 */
export async function sha256Hex(input) {
  const str = String(input ?? '');
  if (typeof globalThis.crypto?.subtle?.digest === 'function') {
    const data = new TextEncoder().encode(str);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return sha256Fallback(str);
}

/**
 * Verify a candidate password against the Pro Demo SHA-256 hash.
 */
export async function verifyProPassword(candidate) {
  if (typeof candidate !== 'string' || !candidate) return false;
  const hex = await sha256Hex(candidate);
  return hex === PRO_PASSWORD_HASH;
}
