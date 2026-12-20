/**
 * Generador RFC-4122 UUIDv4 sin dependencias nativas (seguro en Hermes y Web).
 */
export function generateUuid(): string {
  const randomBytes = new Uint8Array(16);
  const cryptoObj = globalThis.crypto;

  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    cryptoObj.getRandomValues(randomBytes);
  } else {
    for (let i = 0; i < 16; i += 1) {
      randomBytes[i] = Math.floor(Math.random() * 256);
    }
  }

  randomBytes[6] = (randomBytes[6] & 0x0f) | 0x40;
  randomBytes[8] = (randomBytes[8] & 0x3f) | 0x80;

  const hex = Array.from(randomBytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
