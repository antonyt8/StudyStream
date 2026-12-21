import { safeStorage } from 'electron';

const ENC_PREFIX = 'enc_v1:';

export function encryptSecret(plain: string): string {
  if (!plain) return '';
  if (plain.startsWith(ENC_PREFIX)) return plain;
  try {
    if (safeStorage && typeof safeStorage.isEncryptionAvailable === 'function' && safeStorage.isEncryptionAvailable()) {
      const buf = safeStorage.encryptString(plain);
      return `${ENC_PREFIX}${buf.toString('base64')}`;
    }
  } catch {
    // Fallback when running in headless Vitest/Node outside Electron app lifecycle
  }
  return plain;
}

export function decryptSecret(stored: string | undefined | null): string {
  if (!stored) return '';
  if (!stored.startsWith(ENC_PREFIX)) return stored;
  try {
    if (safeStorage && typeof safeStorage.isEncryptionAvailable === 'function' && safeStorage.isEncryptionAvailable()) {
      const b64 = stored.slice(ENC_PREFIX.length);
      return safeStorage.decryptString(Buffer.from(b64, 'base64'));
    }
  } catch {
    return '';
  }
  return '';
}
