const FORMAT = 'sms-finance-wallet-encrypted';
const ITERATIONS = 600_000;
export const MAX_BACKUP_BYTES = 20 * 1024 * 1024;
export const MAX_BACKUP_FILE_BYTES = 28 * 1024 * 1024;

export interface EncryptedBackup {
  format: typeof FORMAT;
  version: 1;
  salt: string;
  iv: string;
  ciphertext: string;
}

export function isEncryptedBackup(value: unknown): value is EncryptedBackup {
  return !!value && typeof value === 'object' &&
    (value as Record<string, unknown>).format === FORMAT;
}

function cryptoApi(): Crypto {
  if (!globalThis.crypto?.subtle) {
    throw new Error('Secure encryption is unavailable on this device. Use a secure browser or the Android app.');
  }
  return globalThis.crypto;
}

function encode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function decode(value: unknown): Uint8Array<ArrayBuffer> {
  if (typeof value !== 'string' || value.length % 4 !== 0 ||
      !/^[A-Za-z0-9+/]*={0,2}$/.test(value)) {
    throw new Error('Invalid encrypted backup file.');
  }
  const binary = atob(value);
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}

async function deriveKey(password: string, salt: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  const crypto = cryptoApi();
  const material = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' },
    material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']
  );
}

export async function encryptBackup(json: string, password: string): Promise<EncryptedBackup> {
  if (password.length < 12) throw new Error('Use a password of at least 12 characters.');
  const data = new TextEncoder().encode(json);
  if (data.byteLength > MAX_BACKUP_BYTES) throw new Error('This wallet exceeds the 20 MB backup limit.');
  const crypto = cryptoApi();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt);
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(FORMAT) }, key, data
  );
  return { format: FORMAT, version: 1, salt: encode(salt), iv: encode(iv), ciphertext: encode(new Uint8Array(encrypted)) };
}

export async function decryptBackup(backup: EncryptedBackup, password: string): Promise<unknown> {
  if (backup.version !== 1 || typeof backup.salt !== 'string' || backup.salt.length !== 24 ||
      typeof backup.iv !== 'string' || backup.iv.length !== 16 ||
      typeof backup.ciphertext !== 'string' || backup.ciphertext.length > Math.ceil((MAX_BACKUP_BYTES + 16) / 3) * 4) {
    throw new Error('Unsupported or invalid encrypted backup file.');
  }
  const salt = decode(backup.salt);
  const iv = decode(backup.iv);
  const ciphertext = decode(backup.ciphertext);
  if (salt.length !== 16 || iv.length !== 12 || ciphertext.length < 16) {
    throw new Error('Invalid encrypted backup file.');
  }
  const key = await deriveKey(password, salt);
  let plaintext: ArrayBuffer;
  try {
    plaintext = await cryptoApi().subtle.decrypt(
      { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(FORMAT) }, key, ciphertext
    );
  } catch {
    throw new Error('Incorrect password or damaged backup file.');
  }
  return JSON.parse(new TextDecoder().decode(plaintext)) as unknown;
}
