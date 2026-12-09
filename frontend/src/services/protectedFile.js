const encoder = new TextEncoder();
const format = 1;
const tag = 'SR2-';
export const MAX_RECOVERY_FILE = 256 * 1024;

export function tagProtectedShare(share) {
  return tag + share;
}

export function isProtectedShare(share) {
  return typeof share === 'string' && share.startsWith(tag);
}

export function untagProtectedShare(share) {
  return share.slice(tag.length);
}

export function toHex(bytes) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex) {
  if (typeof hex !== 'string' || hex.length !== 64 || !/^[0-9a-f]+$/i.test(hex)) {
    throw new Error('The recovery key is invalid.');
  }
  return Uint8Array.from(hex.match(/../g), (byte) => Number.parseInt(byte, 16));
}

function concat(...chunks) {
  const joined = new Uint8Array(chunks.reduce((size, chunk) => size + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(chunk, offset);
    offset += chunk.length;
  }
  return joined;
}

function encodeEnvelope(bytes) {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  }
  return btoa(binary).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
}

async function deriveWrappingKey(crypto, secret, salt) {
  const keyMaterial = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({
    name: 'HKDF', hash: 'SHA-256', salt, info: encoder.encode('PMJAY recovery file wrapping v1'),
  }, keyMaterial, { name: 'AES-KW', length: 256 }, false, ['wrapKey', 'unwrapKey']);
}

function associatedData(userId, commitment) {
  return encoder.encode(JSON.stringify([format, userId, commitment]));
}

export async function recoveryProof(secret, protectedEnrollment, crypto = globalThis.crypto) {
  if (!protectedEnrollment) return secret;
  const domain = encoder.encode('PMJAY protected recovery authentication v1\0');
  return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', concat(domain, fromHex(secret)))));
}

export async function proofCommitment(proof, crypto = globalThis.crypto) {
  return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', fromHex(proof))));
}

export async function protectRecoveryFile(file, secret, userId, commitment, crypto = globalThis.crypto) {
  if (!userId || file.size < 1 || file.size > MAX_RECOVERY_FILE) {
    throw new Error('Choose a file between 1 byte and 256 KiB.');
  }
  const filename = encoder.encode(file.name);
  if (filename.length < 1 || filename.length > 255) throw new Error('Choose a shorter file name.');
  const contents = new Uint8Array(await file.arrayBuffer());
  const plaintext = concat(Uint8Array.of(filename.length), filename, contents);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const wrappingKey = await deriveWrappingKey(crypto, fromHex(secret), salt);
  const dataKey = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']);
  const wrapped = await crypto.subtle.wrapKey('raw', dataKey, wrappingKey, 'AES-KW');
  const ciphertext = await crypto.subtle.encrypt({
    name: 'AES-GCM', iv, additionalData: associatedData(userId, commitment),
  }, dataKey, plaintext);
  return encodeEnvelope(concat(Uint8Array.of(format), salt, iv, new Uint8Array(wrapped), new Uint8Array(ciphertext)));
}

export async function openRecoveryFile(envelope, secret, userId, commitment, crypto = globalThis.crypto) {
  const bytes = Uint8Array.from(atob(envelope.replace(/-/g, '+').replace(/_/g, '/')), (char) => char.charCodeAt(0));
  if (bytes.length < 88 || bytes[0] !== format) throw new Error('Unknown protected file format.');

  const wrappingKey = await deriveWrappingKey(crypto, fromHex(secret), bytes.slice(1, 17));
  const dataKey = await crypto.subtle.unwrapKey('raw', bytes.slice(29, 69), wrappingKey, 'AES-KW',
    { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  const decoded = new Uint8Array(await crypto.subtle.decrypt({
    name: 'AES-GCM', iv: bytes.slice(17, 29), additionalData: associatedData(userId, commitment),
  }, dataKey, bytes.slice(69)));
  const nameLength = decoded[0];
  if (!nameLength || decoded.length <= nameLength + 1) throw new Error('The recovered file is incomplete.');
  const name = new TextDecoder().decode(decoded.slice(1, nameLength + 1))
    .replace(/[\\/\u0000-\u001f\u007f]/g, '_');
  return { name: name && name !== '.' && name !== '..' ? name : 'recovered-file', contents: decoded.slice(1 + nameLength) };
}
