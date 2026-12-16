import test from 'node:test';
import assert from 'node:assert/strict';
import { encryptBackup, decryptBackup, isEncryptedBackup, MAX_BACKUP_BYTES } from '../src/lib/backupCrypto.ts';

test('encrypted backups round trip with fresh randomness and no plaintext', async () => {
  const json = JSON.stringify({ schemaVersion: 2, name: 'Private wallet ₹', transactions: [{ amountPaise: 12345 }] });
  const password = 'a long private passphrase';
  const first = await encryptBackup(json, password);
  const second = await encryptBackup(json, password);
  assert.equal(isEncryptedBackup(first), true);
  assert.equal(isEncryptedBackup(JSON.parse(json)), false);
  assert.notEqual(first.salt, second.salt);
  assert.notEqual(first.iv, second.iv);
  assert.notEqual(first.ciphertext, second.ciphertext);
  assert.equal(JSON.stringify(first).includes('Private wallet'), false);
  assert.deepEqual(await decryptBackup(first, password), JSON.parse(json));
  await assert.rejects(decryptBackup(first, 'incorrect password'), /Incorrect password or damaged/);
  const tampered = { ...first, ciphertext: (first.ciphertext[0] === 'A' ? 'B' : 'A') + first.ciphertext.slice(1) };
  await assert.rejects(decryptBackup(tampered, password), /Incorrect password or damaged/);
});

test('rejects weak passwords, malformed envelopes and oversized plaintext', async () => {
  await assert.rejects(encryptBackup('{}', 'short'), /12 characters/);
  await assert.rejects(encryptBackup('x'.repeat(MAX_BACKUP_BYTES + 1), 'a long private passphrase'), /20 MB/);
  const envelope = await encryptBackup('{}', 'a long private passphrase');
  await assert.rejects(decryptBackup({ ...envelope, version: 2 }, 'password'), /Unsupported/);
  await assert.rejects(decryptBackup({ ...envelope, salt: '!'.repeat(24) }, 'password'), /Invalid/);
});
