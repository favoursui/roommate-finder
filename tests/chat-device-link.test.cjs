const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const { webcrypto } = require('node:crypto');
const chat = {};
const source = fs.readFileSync('components/chat-crypto.ts', 'utf8');
vm.runInNewContext(ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports: chat, crypto: webcrypto, TextEncoder, TextDecoder, Uint8Array, atob, btoa });

test('original device grants existing and future chat access without exporting its private key', async () => {
  const [original, phone, peer] = await Promise.all(Array.from({ length: 3 }, () => chat.createIdentity()));
  const code = await chat.linkCode(phone.publicKey);
  const linked = { ...phone, deviceCode: code };
  const keys = { alice: original.publicKey, bob: peer.publicKey };
  const ctx = { conversation_id: 'thread', sender_id: 'bob' };
  const old = { ...await chat.encryptMessage('earlier', 'thread', 'bob', keys), ...ctx };
  await assert.rejects(chat.decryptMessage(old, 'alice', linked));
  const env = JSON.parse(old.encrypted_content);
  env.keys['alice:' + code] = await chat.shareMessageKey(original, env.keys.alice, await chat.publicKey(phone.publicKey));
  assert.equal(await chat.decryptMessage({ ...old, encrypted_content: JSON.stringify(env) }, 'alice', linked), 'earlier');
  const all = { ...keys, ...chat.recipientKeys('alice', { public_key: original.publicKey, device_keys: { [code]: phone.publicKey } }) };
  const next = { ...await chat.encryptMessage('new', 'thread', 'bob', all), ...ctx };
  for (const device of [original, linked]) assert.equal(await chat.decryptMessage(next, 'alice', device), 'new');
  await assert.rejects(chat.approvalProof(original, env.keys.alice));
  assert.equal(original.privateKey.extractable, false);
});
