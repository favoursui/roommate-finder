'use client';

import { useState, type RefObject } from 'react';
import { X } from 'lucide-react';
import { approvalProof, linkCode, localIdentity, publicKey, shareMessageKey, type ChatIdentity, type KeyDirectory } from './chat-crypto';

type Request = <T>(path: string, options?: RequestInit) => Promise<T>;
const post = (body: object) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export function ChatDeviceLink({ dialogRef, title, user, identity, request, refresh }: {
  dialogRef: RefObject<HTMLDialogElement | null>; title: string;
  user: string; identity: ChatIdentity | null; request: Request; refresh: () => void;
}) {
  const [code, setCode] = useState('');
  const [issued, setIssued] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const original = identity && !identity.deviceCode;

  async function requestCode() {
    const local = await navigator.locks.request(`rmf-chat:${user}`, () => localIdentity(user));
    const result = await request<{ code: string }>('chat/devices/request', post({ public_key: local.publicKey }));
    if (await linkCode(local.publicKey) !== result.code) throw new Error('Device code mismatch. Try again.');
    setIssued(result.code.match(/.{4}/g)!.join('-'));
    setNotice('On your original browser, open any conversation and choose “Link a device” from the three-dot menu. Enter this code within 10 minutes.');
  }

  async function checkApproval() {
    const directory = await request<KeyDirectory>(`chat/keys/${user}`);
    if (!directory.device_keys?.[issued.replaceAll('-', '')]) {
      setNotice('Waiting for approval from your original browser.');
      return;
    }
    setNotice('Device linked. Your messages are ready.');
    setIssued('');
    refresh();
  }

  async function approve() {
    if (!identity || identity.deviceCode) return;
    const normalized = code.replace(/[\s-]/g, '').toLowerCase();
    if (!/^[a-f0-9]{16}$/.test(normalized)) throw new Error('Enter the complete code shown on your other device.');
    const path = `chat/devices/${normalized}`;
    const pending = await request<{ challenge: string; public_key: string }>(`${path}/challenge`);
    if (await linkCode(pending.public_key) !== normalized) throw new Error('Device key mismatch. Request a new code.');
    const destination = await publicKey(pending.public_key);
    const proof = await approvalProof(identity, pending.challenge);
    const { history_token } = await request<{ history_token: string }>(`${path}/approve`, post({ proof }));
    let cursor: string | null = null;
    let skipped = 0;
    setNotice('Device approved. Keep this page open while earlier messages are shared.');
    do {
      const batch: { items: { id: string; wrapped: string }[]; next: string | null } =
        await request(`${path}/history${cursor ? '?after=' + encodeURIComponent(cursor) : ''}`);
      const grants = [];
      for (const item of batch.items) {
        try { grants.push({ id: item.id, source: item.wrapped, wrapped: await shareMessageKey(identity, item.wrapped, destination) }); }
        catch { skipped++; }
      }
      if (grants.length) await request(`${path}/history`, post({ history_token, grants }));
      cursor = batch.next;
    } while (cursor);
    setNotice(skipped ? `Device linked. ${skipped} earlier messages could not be unlocked.` : 'Device linked. Open Messages on your other device.');
    setCode('');
  }

  async function run(action: () => Promise<void>) {
    setBusy(true); setNotice('');
    try { await action(); } catch (error) { setNotice(error instanceof Error ? error.message : 'Linking failed. Try again.'); }
    finally { setBusy(false); }
  }

  return <dialog ref={dialogRef} className="dashboard-dialog chat-device-link" aria-labelledby="chat-device-title"
    onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
    <div>
      <h2 id="chat-device-title">{title}</h2>
      {original ? <>
        <label>Code from your other device
          <input autoComplete="off" spellCheck={false} disabled={busy} value={code} onChange={e => setCode(e.target.value)} />
        </label>
        <button type="button" disabled={busy || !code.trim()} onClick={() => void run(approve)}>Approve and share history</button>
      </> : <>
        <button type="button" disabled={busy} onClick={() => void run(requestCode)}>{issued ? 'Renew link code' : 'Get link code'}</button>
        {issued && <><strong>{issued}</strong><button type="button" disabled={busy} onClick={() => void run(checkApproval)}>Check approval</button></>}
      </>}
      <p role="status">{notice || (original ? 'Only enter a code displayed on a device you own.' : 'Use your original browser to approve this device and share earlier messages.')}</p>
      <button type="button" className="dashboard-dialog-close" aria-label="Close device linking" onClick={() => dialogRef.current?.close()}><X size={20} /></button>
    </div>
  </dialog>;
}
