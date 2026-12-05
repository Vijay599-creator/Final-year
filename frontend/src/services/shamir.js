import { isProtectedShare, proofCommitment, protectRecoveryFile, recoveryProof, tagProtectedShare, toHex, untagProtectedShare } from './protectedFile.js';

/**
 * PM-JAY Secure Platform — 3-of-5 Shamir Secret Sharing Service
 *
 * Mathematical Foundations:
 *   - Polynomial arithmetic over Galois Field GF(256) / GF(2^8).
 *   - Threshold k = 3, Total shares n = 5.
 *   - Polynomial: f(x) = a0 + a1*x + a2*x^2 (where a0 = secret byte, a1, a2 = random bytes).
 *   - Any 3 distinct shares (x, y) reconstruct f(0) using Lagrange basis polynomials.
 *   - Any 2 shares provide information-theoretically zero advantage.
 */
// ----------------------------------------------------------------
// Galois Field GF(256) Arithmetic Tables (Rijndael AES Polynomial 0x11B)
// Generator 3 (0x03) generates all 255 non-zero elements
// ----------------------------------------------------------------
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);

function gfMulRaw(a, b) {
  let p = 0;
  while (a > 0 && b > 0) {
    if (b & 1) p ^= a;
    if (a & 0x80) a = (a << 1) ^ 0x11b;
    else a <<= 1;
    b >>= 1;
  }
  return p & 0xff;
}

(function initGaloisField() {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    EXP[i + 255] = x;
    LOG[x] = i;
    x = gfMulRaw(x, 3);
  }
  LOG[0] = 0; // log(0) is mathematically undefined
})();

function gfAdd(a, b) {
  return a ^ b;
}

function gfMultiply(a, b) {
  if (a === 0 || b === 0) return 0;
  return EXP[LOG[a] + LOG[b]];
}

function gfDivide(a, b) {
  if (b === 0) throw new Error('Division by zero in GF(256)');
  if (a === 0) return 0;
  return EXP[(LOG[a] - LOG[b] + 255) % 255];
}

// ----------------------------------------------------------------
// Shamir 3-of-5 Core Operations
// ----------------------------------------------------------------

const THRESHOLD = 3;
const TOTAL_SHARES = 5;

const TRUSTEE_ROLES = [
  { index: 1, title: 'State Health Agency (SHA) Director' },
  { index: 2, title: 'Hospital Medical Superintendent' },
  { index: 3, title: 'District Health Officer (DHO)' },
  { index: 4, title: 'National Health Authority (NHA) Admin' },
  { index: 5, title: 'Lead Security & Audit Officer' },
];

const KEY_LENGTH = 32;

export async function createRecoveryEnrollment(webCrypto = globalThis.crypto, { file, userId } = {}) {
  if (!webCrypto?.subtle) {
    throw new Error('Recovery enrollment requires HTTPS or localhost.');
  }

  const secret = webCrypto.getRandomValues(new Uint8Array(KEY_LENGTH));
  const coefficients = webCrypto.getRandomValues(new Uint8Array(KEY_LENGTH * 2));
  const shares = splitSecret(secret, coefficients);
  if (!file) {
    const commitment = new Uint8Array(await webCrypto.subtle.digest('SHA-256', secret));
    return { commitment: toHex(commitment), shares };
  }
  const key = toHex(secret);
  const proof = await recoveryProof(key, true, webCrypto);
  const commitment = await proofCommitment(proof, webCrypto);
  const protectedFile = await protectRecoveryFile(file, key, userId, commitment, webCrypto);
  return {
    commitment, protectedFile,
    shares: shares.map((share) => ({ ...share, shareHex: tagProtectedShare(share.shareHex) })),
  };
}

function splitSecret(secretBytes, coefficients) {
  const shareBuffers = Array.from({ length: TOTAL_SHARES }, () => new Uint8Array(KEY_LENGTH));

  for (let byteIdx = 0; byteIdx < secretBytes.length; byteIdx++) {
    const a0 = secretBytes[byteIdx]; // secret byte
    const a1 = coefficients[byteIdx * 2];
    const a2 = coefficients[byteIdx * 2 + 1];

    // Evaluate f(x) = a0 + a1*x + a2*x^2 for x = 1..5
    for (let x = 1; x <= TOTAL_SHARES; x++) {
      const xTerm1 = gfMultiply(a1, x);
      const xTerm2 = gfMultiply(a2, gfMultiply(x, x));
      const y = gfAdd(a0, gfAdd(xTerm1, xTerm2));
      shareBuffers[x - 1][byteIdx] = y;
    }
  }

  return TRUSTEE_ROLES.map((trustee) => {
    const rawShare = Uint8Array.of(trustee.index, ...shareBuffers[trustee.index - 1]);
    return {
      x: trustee.index,
      shareHex: toHex(rawShare),
      trusteeTitle: trustee.title,
    };
  });
}

export function combineShares(shareHexArray) {
  if (!Array.isArray(shareHexArray) || shareHexArray.length !== THRESHOLD) {
    throw new Error('Enter three distinct trustee shares.');
  }

  const protectedEnrollment = shareHexArray.every(isProtectedShare);
  if (!protectedEnrollment && shareHexArray.some(isProtectedShare)) {
    throw new Error('Use shares from the same recovery enrollment.');
  }
  const activeShares = shareHexArray.map((share) => {
    const hex = protectedEnrollment ? untagProtectedShare(share) : share;
    if (typeof hex !== 'string' || !/^0[1-5][0-9a-f]{64}$/i.test(hex) || hex.length !== 66) {
      throw new Error('Each trustee share must be a valid 66-character hexadecimal string.');
    }
    const [index, ...bytes] = hex.match(/../g);
    return { x: Number(index), yBytes: bytes.map((byte) => Number.parseInt(byte, 16)) };
  });

  if (new Set(activeShares.map(({ x }) => x)).size !== THRESHOLD) {
    throw new Error('Enter three distinct trustee shares.');
  }

  const resultBytes = new Uint8Array(KEY_LENGTH);

  for (let byteIdx = 0; byteIdx < KEY_LENGTH; byteIdx++) {
    let secretByte = 0;

    for (let i = 0; i < THRESHOLD; i++) {
      const xi = activeShares[i].x;
      const yi = activeShares[i].yBytes[byteIdx];

      // Compute Lagrange basis polynomial L_i(0) = Prod_{j != i} (0 - xj) / (xi - xj)
      let li = 1;
      for (let j = 0; j < THRESHOLD; j++) {
        if (i === j) continue;
        const xj = activeShares[j].x;
        const numerator = xj; // In GF(256), (0 - xj) = xj
        const denominator = gfAdd(xi, xj); // (xi - xj) = xi ^ xj
        const term = gfDivide(numerator, denominator);
        li = gfMultiply(li, term);
      }

      secretByte = gfAdd(secretByte, gfMultiply(yi, li));
    }

    resultBytes[byteIdx] = secretByte;
  }

  return toHex(resultBytes);
}
