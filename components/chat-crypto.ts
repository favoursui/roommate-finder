// Versioned browser envelope. Private keys remain non-exportable in IndexedDB.
export type ChatIdentity = { privateKey: CryptoKey; publicKey: string; deviceCode?: string };
type Envelope = { v: 1; ciphertext: string; keys: Record<string, string> };
const algorithm = { name: 'RSA-OAEP', hash: 'SHA-256' };
const bytes = (value: string) => Uint8Array.from(atob(value), c => c.charCodeAt(0));
const base64 = (value: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(value)));
const context = (conversation: string, sender: string) => new TextEncoder().encode(`rmf-chat-v1:${conversation}:${sender}`);

async function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('rmf-chat-keys', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('identities');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('Allow browser storage to use messages.'));
  });
}
async function stored(user: string, value?: ChatIdentity): Promise<ChatIdentity | undefined> {
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('identities', value ? 'readwrite' : 'readonly');
      const request = value ? tx.objectStore('identities').put(value, user) : tx.objectStore('identities').get(user);
      tx.oncomplete = () => resolve(value || request.result);
      tx.onerror = () => reject(new Error('Unable to save messaging keys in this browser.'));
      tx.onabort = () => reject(new Error('Unable to save messaging keys in this browser.'));
    });
  } finally { db.close(); }
}
export async function createIdentity(): Promise<ChatIdentity> {
  const pair = await crypto.subtle.generateKey({ ...algorithm, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) }, false, ['wrapKey', 'unwrapKey']);
  return { privateKey: pair.privateKey, publicKey: JSON.stringify(await crypto.subtle.exportKey('jwk', pair.publicKey)) };
}
export type KeyDirectory = { public_key: string; device_keys?: Record<string, string> };
export class LinkRequired extends Error {}
export async function localIdentity(user: string) {
  let local = await stored(user);
  if (!local) { local = await createIdentity(); await stored(user, local); }
  return local;
}
export async function prepareIdentity(user: string, getPublic: () => Promise<KeyDirectory | null>, publish: (key: string) => Promise<void>) {
  if (!crypto.subtle || !navigator.locks) throw new Error('Open this page using HTTPS or localhost to use messages.');
  return navigator.locks.request(`rmf-chat:${user}`, async () => {
    const remote = await getPublic();
    const local = await localIdentity(user);
    if (!remote) await publish(local.publicKey);
    else if (local.publicKey !== remote.public_key) {
      const deviceCode = Object.keys(remote.device_keys || {}).find(code => remote.device_keys?.[code] === local.publicKey);
      if (!deviceCode) throw new LinkRequired('Link this browser to unlock your messages.');
      return { ...local, deviceCode };
    }
    return local;
  });
}
export function recipientKeys(user: string, directory: KeyDirectory) {
  const result: Record<string, string> = { [user]: directory.public_key };
  for (const [code, key] of Object.entries(directory.device_keys || {})) result[`${user}:${code}`] = key;
  return result;
}
export async function linkCode(key: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  return Array.from(new Uint8Array(digest).slice(0, 8), byte => byte.toString(16).padStart(2, '0')).join('');
}
export async function approvalProof(identity: ChatIdentity, challenge: string) {
  const key = await crypto.subtle.unwrapKey('raw', bytes(challenge), identity.privateKey,
    { name: 'RSA-OAEP', label: new TextEncoder().encode('rmf-chat-link-v1') },
    { name: 'AES-GCM' }, true, ['decrypt']);
  return base64(await crypto.subtle.exportKey('raw', key));
}
export async function shareMessageKey(identity: ChatIdentity, wrapped: string, destination: CryptoKey) {
  const key = await crypto.subtle.unwrapKey('raw', bytes(wrapped), identity.privateKey, 'RSA-OAEP',
    { name: 'AES-GCM' }, true, ['decrypt']);
  return base64(await crypto.subtle.wrapKey('raw', key, destination, 'RSA-OAEP'));
}
export async function publicKey(value: string) {
  return crypto.subtle.importKey('jwk', JSON.parse(value), algorithm, false, ['wrapKey']);
}
export async function encryptMessage(text: string, conversation: string, sender: string, recipients: Record<string, string>) {
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: context(conversation, sender) }, key, new TextEncoder().encode(text));
  const keys: Record<string, string> = {};
  for (const [id, value] of Object.entries(recipients)) keys[id] = base64(await crypto.subtle.wrapKey('raw', key, await publicKey(value), 'RSA-OAEP'));
  return { encrypted_content: JSON.stringify({ v: 1, ciphertext: base64(ciphertext), keys } satisfies Envelope), encryption_nonce: base64(iv.buffer), message_type: 'text' };
}
export async function decryptMessage(message: { encrypted_content: string | null; encryption_nonce: string | null; conversation_id: string; sender_id: string }, user: string, identity: ChatIdentity) {
  const envelope: Envelope = JSON.parse(message.encrypted_content || '');
  const slot = identity.deviceCode ? `${user}:${identity.deviceCode}` : user;
  if (envelope.v !== 1 || !envelope.keys[slot] || !message.encryption_nonce) throw new Error('Unsupported message');
  const key = await crypto.subtle.unwrapKey('raw', bytes(envelope.keys[slot]), identity.privateKey, 'RSA-OAEP', { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(message.encryption_nonce), additionalData: context(message.conversation_id, message.sender_id) }, key, bytes(envelope.ciphertext));
  return new TextDecoder().decode(plaintext);
}
