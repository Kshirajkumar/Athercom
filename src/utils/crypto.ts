// Real Web Crypto API ECDH P-256 + AES-GCM-256 End-to-End Encryption

const KEY_STORAGE_PREFIX = 'campus_chat_e2ee_keypair_v1_';

export interface StoredKeyPair {
  publicKeyJwk: string;
  privateKeyJwk: string;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function generateIdentityKeyPair(): Promise<StoredKeyPair> {
  const pair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveKey']
  );
  const pub = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const priv = await crypto.subtle.exportKey('jwk', pair.privateKey);
  return {
    publicKeyJwk: JSON.stringify(pub),
    privateKeyJwk: JSON.stringify(priv),
  };
}

export async function getOrCreateLocalKeyPair(uid: string): Promise<StoredKeyPair> {
  const storageKey = `${KEY_STORAGE_PREFIX}${uid}`;
  try {
    const existing = window.localStorage.getItem(storageKey);
    if (existing) {
      const parsed = JSON.parse(existing) as StoredKeyPair;
      if (parsed.publicKeyJwk && parsed.privateKeyJwk) {
        return parsed;
      }
    }
  } catch {
    // Regenerate below
  }
  const generated = await generateIdentityKeyPair();
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(generated));
  } catch {
    // Private storage unavailable; keep in-memory for session
  }
  return generated;
}

export async function deriveSharedAesKey(
  myPrivateKeyJwk: string,
  peerPublicKeyJwk: string
): Promise<CryptoKey> {
  const privKey = await crypto.subtle.importKey(
    'jwk',
    JSON.parse(myPrivateKeyJwk) as JsonWebKey,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveKey']
  );
  const pubKey = await crypto.subtle.importKey(
    'jwk',
    JSON.parse(peerPublicKeyJwk) as JsonWebKey,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );
  return crypto.subtle.deriveKey(
    { name: 'ECDH', public: pubKey },
    privKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptMessage(
  plaintext: string,
  sharedKey: CryptoKey
): Promise<{ ciphertext: string; iv: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    sharedKey,
    encoded
  );
  return {
    ciphertext: bytesToBase64(new Uint8Array(encrypted)),
    iv: bytesToBase64(iv),
  };
}

export async function decryptMessage(
  ciphertext: string,
  iv: string,
  sharedKey: CryptoKey
): Promise<string> {
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: base64ToBytes(iv) },
    sharedKey,
    base64ToBytes(ciphertext)
  );
  return new TextDecoder().decode(decrypted);
}
