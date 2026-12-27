import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateIdentityKeyPair,
  deriveSharedAesKey,
  encryptMessage,
  decryptMessage,
} from './crypto';

test('ECDH P-256 + AES-GCM-256 roundtrip encrypts and decrypts for both peers', async () => {
  const alice = await generateIdentityKeyPair();
  const bob = await generateIdentityKeyPair();

  const aliceShared = await deriveSharedAesKey(alice.privateKeyJwk, bob.publicKeyJwk);
  const bobShared = await deriveSharedAesKey(bob.privateKeyJwk, alice.publicKeyJwk);

  const secret = 'See you at the library at 5 pm 🔐';
  const encrypted = await encryptMessage(secret, aliceShared);
  assert.notEqual(encrypted.ciphertext, secret);
  assert.ok(encrypted.iv.length > 0);

  const decryptedByBob = await decryptMessage(encrypted.ciphertext, encrypted.iv, bobShared);
  assert.equal(decryptedByBob, secret);
});

test('wrong peer key cannot decrypt E2EE message', async () => {
  const alice = await generateIdentityKeyPair();
  const bob = await generateIdentityKeyPair();
  const eve = await generateIdentityKeyPair();

  const aliceBob = await deriveSharedAesKey(alice.privateKeyJwk, bob.publicKeyJwk);
  const eveBob = await deriveSharedAesKey(eve.privateKeyJwk, bob.publicKeyJwk);

  const encrypted = await encryptMessage('Top secret lab answers', aliceBob);
  await assert.rejects(() => decryptMessage(encrypted.ciphertext, encrypted.iv, eveBob));
});
